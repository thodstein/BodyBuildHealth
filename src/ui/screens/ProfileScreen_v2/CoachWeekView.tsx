/**
 * CoachWeekView — «неделя» в режиме тренера: задачи по дням и обзор.
 *
 * Что здесь честно:
 *  • задачи стоят по СВОИМ датам (данные тренера);
 *  • тренировки показаны как ФАКТ («в этот день тренировался»), а не как план:
 *    программа хранит список дней, но не привязку к дням недели — раскладывать
 *    будущее по календарю было бы выдумкой;
 *  • «обзор недели» перечисляет только проверяемые поводы: нет программы,
 *    прошлая неделя не выполнена, чек-ин был не на этой неделе, есть комментарий.
 *
 * Напоминания — opt-in: без нажатия тренера ничего не ставится. На веб-сборке
 * плагин недоступен — это сказано прямо, а не «напоминания включены» впустую.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { NativeIcon } from '../../native/NativeIcons';
import { colors, withAlpha } from './ui';
import type { CoachWeek, CoachWeekDay } from '../../../engines/coach/coach-week.engine';
import { coachTaskReminderKey, planCoachReminders } from '../../../engines/coach/coach-week.engine';
import type { CoachTask } from '../../../engines/coach/coach-planner.engine';
import {
  readCoachReminderSettings,
  setCoachRemindersEnabled,
  writeCoachReminderSettingsChecked,
  type CoachReminderSettings,
} from '../../../engines/coach/coach-reminders.engine';
import type { SyncDueResult } from '../../../core/notifications';
import {
  clearNotifySnooze,
  coachSnoozeKey,
  isMasterNotificationsEnabled,
  loadFeatureNotifyPrefs,
  queueDueNotificationSync,
  readNotifySnooze,
  setNotifySnooze,
  shiftTimeOutOfQuietHours,
  syncDueNotifications,
} from '../../../core/notifications';
import { localIsoDate, parseLocalIsoDate } from '../../../core/local-date';
import { useAndroidBackHandler } from '../../../core/use-android-back';
import { formatProfileDate, pick, tr, useLocale, type Locale } from './profile-i18n';

const ACCENT = colors.primary;

interface CoachWeekViewProps {
  week: CoachWeek;
  /** Задачи (для напоминаний) — тот же массив, что в неделе. */
  tasks: readonly import('../../../engines/coach/coach-planner.engine').CoachTask[];
  /** Смещение показанной недели от текущей: 0 — текущая, -1 — прошлая… */
  weekOffset?: number;
  /** Настоящая «сегодня» для напоминаний (не зависит от показанной недели). */
  currentToday?: string;
  /** Пролистать на прошлую неделю. */
  onPrevWeek?: () => void;
  /** Вернуться к более поздней неделе (до текущей). */
  onNextWeek?: () => void;
  /** Переход к карточке атлета (фильтр списка по имени). */
  onSelectAthlete?: (athleteId: string, athleteName: string) => void;
  /** Журнал действий: напоминания — тоже действие тренера. */
  onAudit?: (kind: 'reminders-enabled' | 'reminders-disabled') => void;
}

const cardStyle: React.CSSProperties = {
  background: 'var(--surface-1, #12161d)',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.10))',
  borderRadius: 16,
  padding: 14,
};

const ghostBtn: React.CSSProperties = {
  appearance: 'none',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.14))',
  background: 'var(--surface-2, rgba(255,255,255,0.05))',
  color: 'var(--ink, #fff)',
  borderRadius: 10,
  padding: '7px 11px',
  minHeight: 44,
  display: 'inline-flex',
  alignItems: 'center',
  fontSize: 11.5,
  fontWeight: 700,
  cursor: 'pointer',
};

const weekNavBtn: React.CSSProperties = {
  ...ghostBtn,
  minWidth: 44,
  minHeight: 44,
  justifyContent: 'center',
  padding: '7px 10px',
  fontFamily: 'inherit',
};

const linkBtn: React.CSSProperties = {
  appearance: 'none',
  border: 'none',
  background: 'transparent',
  color: 'rgba(255,255,255,0.88)',
  padding: '4px 0',
  minHeight: 44,
  fontSize: 11.5,
  lineHeight: 1.45,
  textAlign: 'left',
  cursor: 'pointer',
};

/** Честное сообщение, когда все задачи со временем уже в прошлом. */
const PAST_REMINDERS_MESSAGE = 'Все задачи со временем уже прошли — напоминать не о чем.';

/** Время задачи/напоминания для карточки выбранного дня. */
function taskTimeLabel(task: { time?: string | null; reminder?: string | null }, locale: Locale = 'ru'): string {
  const time = String(task.time ?? '').trim();
  const reminder = String(task.reminder ?? '').trim();
  if (time && reminder && reminder !== time) {
    return locale === 'en' ? `${time} · reminder ${reminder}` : `${time} · напоминание ${reminder}`;
  }
  if (time) return time;
  if (reminder) return locale === 'en' ? `reminder ${reminder}` : `напоминание ${reminder}`;
  return '';
}

const COACH_SNOOZE_TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const COACH_SNOOZE_OFF = 'Напоминания тренера выключены — отложить нельзя';
const COACH_SNOOZE_QUOTA_FAIL = 'Не хватило места в хранилище — изменение не сохранено. Освободите место и повторите.';

/** Время напоминания задачи тренера — тот же приоритет и формат, что в planCoachReminders. */
function coachReminderTime(task: Pick<CoachTask, 'reminder' | 'time'>): { hour: number; minute: number } | null {
  for (const candidate of [task.reminder, task.time]) {
    const value = String(candidate ?? '').trim();
    const m = COACH_SNOOZE_TIME_RE.exec(value);
    if (m) return { hour: Number(m[1]), minute: Number(m[2]) };
  }
  return null;
}

function coachReminderRawMs(task: CoachTask): number | null {
  const hm = coachReminderTime(task);
  if (!hm) return null;
  const day = parseLocalIsoDate(task.date);
  if (!day) return null;
  const ms = new Date(day.getFullYear(), day.getMonth(), day.getDate(), hm.hour, hm.minute, 0, 0).getTime();
  return Number.isFinite(ms) ? ms : null;
}

/**
 * База для snooze задачи тренера: ближайшее фактическое срабатывание
 * (дата+время с учётом тихих часов, если сырой момент ещё впереди), но не
 * раньше «сейчас». Та же семантика, что у заметок и планера.
 */
function coachSnoozeBaseMs(task: CoachTask, nowMs: number): number {
  const raw = coachReminderRawMs(task);
  if (raw == null) return nowMs;
  const prefs = loadFeatureNotifyPrefs();
  const effectiveRaw = raw > nowMs ? shiftTimeOutOfQuietHours(raw, prefs, nowMs) : raw;
  return Math.max(nowMs, effectiveRaw);
}

/** Ближайшее локальное 09:00 (сегодня, если ещё не наступило, иначе завтра) — для «До утра». */
function nextMorningMs(nowMs: number): number {
  const now = new Date(nowMs);
  const morning = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 9, 0, 0, 0);
  if (morning.getTime() <= now.getTime()) morning.setDate(morning.getDate() + 1);
  return morning.getTime();
}

function formatCoachSnoozeNotice(
  untilMs: number,
  prefs: ReturnType<typeof loadFeatureNotifyPrefs>,
  nowMs: number,
): string {
  const effectiveMs = shiftTimeOutOfQuietHours(untilMs, prefs, nowMs);
  const d = new Date(effectiveMs);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const sameDay = d.toDateString() === new Date(nowMs).toDateString();
  return sameDay
    ? `Напоминание отложено до ${hh}:${mm}`
    : `Напоминание отложено до ${hh}:${mm} (${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')})`;
}

function dayAriaLabel(day: CoachWeekDay, locale: Locale): string {
  const parts = [day.label];
  if (locale === 'en') {
    if (day.isToday) parts.push('today');
    parts.push(`tasks: ${day.tasks.length}`);
    if (day.trained.length > 0) parts.push(`trained ${day.trained.length}`);
    return parts.join(', ');
  }
  if (day.isToday) parts.push('сегодня');
  parts.push(`задач: ${day.tasks.length}`);
  if (day.trained.length > 0) parts.push(`тренировались ${day.trained.length}`);
  return parts.join(', ');
}

function ls(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

function WeekNote(props: { title: string; children: React.ReactNode; tone?: 'warn' | 'muted' }) {
  return (
    <div style={{ marginTop: 8 }}>
      <div
        style={{
          fontSize: 10.5,
          fontWeight: 800,
          letterSpacing: 0.2,
          color: props.tone === 'warn' ? colors.warning : colors.textMuted,
        }}
      >
        {props.title}
      </div>
      <div style={{ marginTop: 3, display: 'flex', flexDirection: 'column', gap: 2 }}>{props.children}</div>
    </div>
  );
}

export function CoachWeekView({
  week,
  tasks,
  weekOffset = 0,
  currentToday,
  onPrevWeek,
  onNextWeek,
  onSelectAthlete,
  onAudit,
}: CoachWeekViewProps) {
  const locale = useLocale();
  const L = (ru: string) => tr(locale, ru);
  const localizeSnooze = (s: string): string => {
    if (locale !== 'en') return s;
    const m = /^Напоминание отложено до (\d{2}:\d{2})(?: \((\d{2})\.(\d{2})\))?$/.exec(s);
    return m ? `Reminder snoozed until ${m[1]}${m[2] ? ` (${m[2]}/${m[3]})` : ''}` : L(s);
  };
  const [reminders, setReminders] = useState(() => readCoachReminderSettings(ls()));
  const [masterOn, setMasterOn] = useState(() => isMasterNotificationsEnabled());
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  // Snooze напоминаний задач тренера: открытое меню, честный статус действия
  // и ссылки на триггеры/меню (возврат фокуса и клавиатура).
  const [snoozeMenuFor, setSnoozeMenuFor] = useState<string | null>(null);
  const [snoozeNotice, setSnoozeNotice] = useState<string | null>(null);
  const [snoozeTick, setSnoozeTick] = useState(0);
  const snoozeTriggerRefs = useRef<Map<string, HTMLButtonElement | null>>(new Map());
  const snoozeMenuRef = useRef<HTMLDivElement | null>(null);
  /** Клавиатурное открытие меню — после рендера перевести фокус на первый пункт. */
  const snoozeFocusFirstRef = useRef(false);
  const lastSyncedSignatureRef = useRef<string | null>(null);
  const masterOffSyncRef = useRef(false);
  const toggleInProgressRef = useRef(false);
  const autoRunIdRef = useRef(0);
  const aliveRef = useRef(true);
  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);
  // Мастер-переключатель уведомлений может менять карточка RemindersCard
  // (событие he-notify-master) или другая вкладка/возврат в приложение.
  useEffect(() => {
    const refreshMasterState = () => {
      setMasterOn(isMasterNotificationsEnabled());
      const stored = readCoachReminderSettings(ls());
      setReminders((prev) => (prev.enabled === stored.enabled && prev.enabledAt === stored.enabledAt ? prev : stored));
    };
    window.addEventListener('he-notify-master', refreshMasterState);
    window.addEventListener('storage', refreshMasterState);
    window.addEventListener('focus', refreshMasterState);
    const onVisibility = () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'hidden') refreshMasterState();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('he-notify-master', refreshMasterState);
      window.removeEventListener('storage', refreshMasterState);
      window.removeEventListener('focus', refreshMasterState);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  // Выбор дня относится к конкретной неделе: при смене недели сбрасываем.
  useEffect(() => {
    setSelectedDate(null);
  }, [week.weekStart]);

  // Статус напоминаний относится к текущей неделе: при листании недель старый
  // результат не должен висеть на чужой неделе.
  useEffect(() => {
    setResult(null);
  }, [weekOffset]);

  // Напоминания всегда считаются от НАСТОЯЩЕЙ текущей даты, даже если тренер
  // пролистал неделю назад: в прошлой неделе `isToday` отсутствует, и брать
  // «сегодня» из weekStart было бы ошибкой (расписание бы пересобралось/снялось).
  const remindersToday = currentToday ?? localIsoDate();
  const isCurrentWeek = weekOffset === 0;
  const selectedDay = selectedDate ? (week.days.find((d) => d.date === selectedDate) ?? null) : null;
  const planned = useMemo(
    () => planCoachReminders(tasks, { today: remindersToday, now: Date.now() }),
    [tasks, remindersToday],
  );
  // Были ли вообще задачи со временем (без учёта текущего часа) — нужно, чтобы
  // отличить «всё уже прошло» от «времени в задачах нет».
  const hasTimedTasks = useMemo(
    () => planCoachReminders(tasks, { today: remindersToday }).length > 0,
    [tasks, remindersToday],
  );
  // Подпись набора задач: меняется при правке/закрытии/удалении — тогда
  // включённые напоминания пересобираются, чтобы старые не висели.
  const tasksSignature = useMemo(
    () => JSON.stringify(tasks.map((t) => [t.id, t.date, t.time ?? '', t.reminder ?? '', t.title, t.done])),
    [tasks],
  );
  /**
   * Активные отложенные напоминания: нужны меню, чтобы честно показать
   * «Сбросить отложенное». Перечитываем при открытии/закрытии меню, смене
   * дня/недели и после записи.
   */
  const snoozeMap = useMemo<Record<string, number>>(
    () => readNotifySnooze(ls()),
    [snoozeMenuFor, snoozeTick, selectedDate, week.weekStart],
  );

  // Меню принадлежит выбранному дню/неделе: смена дня/недели закрывает его и
  // сбрасывает статус, чтобы он не висел над чужой задачей.
  useEffect(() => {
    setSnoozeMenuFor(null);
    setSnoozeNotice(null);
  }, [selectedDate, week.weekStart, weekOffset, remindersToday]);
  // Правка задач/перерисовка списка тоже закрывает меню, иначе оно осталось бы
  // над изменившейся строкой.
  useEffect(() => {
    setSnoozeMenuFor(null);
  }, [tasks, tasksSignature]);

  /* ── Snooze: компактное меню «Отложить напоминание» ───────────────── */
  useEffect(() => {
    if (!snoozeMenuFor) return;
    const id = snoozeMenuFor;
    if (snoozeFocusFirstRef.current) {
      snoozeFocusFirstRef.current = false;
      try {
        snoozeMenuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
      } catch {
        /* focus is best-effort */
      }
    }
    const closeMenu = (returnFocus: boolean) => {
      setSnoozeMenuFor((cur) => (cur === id ? null : cur));
      if (returnFocus) snoozeTriggerRefs.current.get(id)?.focus();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeMenu(true);
        return;
      }
      if (event.key === 'Tab') {
        // Tab закрывает меню и возвращает фокус на триггер, а не оставляет
        // открытый слой без фокуса.
        event.preventDefault();
        closeMenu(true);
        return;
      }
      const menu = snoozeMenuRef.current;
      if (!menu) return;
      const items = Array.from(menu.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'));
      if (items.length === 0) return;
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        const active = document.activeElement as HTMLElement | null;
        const idx = active ? items.indexOf(active as HTMLButtonElement) : -1;
        const next =
          event.key === 'ArrowDown'
            ? idx < 0
              ? 0
              : (idx + 1) % items.length
            : idx < 0
              ? items.length - 1
              : (idx - 1 + items.length) % items.length;
        items[next]?.focus();
        return;
      }
      if (event.key === 'Home' || event.key === 'End') {
        event.preventDefault();
        (event.key === 'Home' ? items[0] : items[items.length - 1])?.focus();
        return;
      }
      if (event.key === 'Enter' || event.key === ' ' || event.key === 'Spacebar') {
        const active = document.activeElement as HTMLElement | null;
        if (active && menu.contains(active) && active.getAttribute('role') === 'menuitem') {
          event.preventDefault();
          active.click();
        }
      }
    };
    const onOutside = (event: Event) => {
      const target = event.target as Element | null;
      if (
        target &&
        typeof target.closest === 'function' &&
        target.closest('[data-coach="day-snooze"], [data-coach="day-snooze-menu"]')
      ) {
        return;
      }
      closeMenu(false);
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onOutside);
    document.addEventListener('click', onOutside);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onOutside);
      document.removeEventListener('click', onOutside);
    };
  }, [snoozeMenuFor]);

  // Аппаратная «назад» (APK, LIFO) закрывает только меню и возвращает фокус на кнопку.
  useAndroidBackHandler(!!snoozeMenuFor, () => {
    if (!snoozeMenuFor) return;
    const id = snoozeMenuFor;
    setSnoozeMenuFor((cur) => (cur === id ? null : cur));
    snoozeTriggerRefs.current.get(id)?.focus();
  });

  // (планировщик вынесен в core/notifications)

  // Пока напоминания включены, правка планера пересобирает расписание
  // (debounce схлопывает серию изменений в один пересчёт).
  useEffect(() => {
    // Просмотр прошлой недели — только чтение: напоминания относятся к
    // настоящей текущей неделе, поэтому ничего не пересобираем и не снимаем.
    if (!isCurrentWeek) return;
    if (masterOn) masterOffSyncRef.current = false;
    if (toggleInProgressRef.current) return;
    if (!reminders.enabled) {
      lastSyncedSignatureRef.current = null;
      return;
    }
    if (!masterOn) {
      // Мастер уведомлений выключен: не ставим 730000+ и снимаем возможный
      // «хвост» диапазона. Саму настройку enabled не трогаем — когда мастер
      // снова включат, авто-эффект пересоберёт расписание.
      lastSyncedSignatureRef.current = null;
      setResult('Уведомления выключены в настройках профиля — напоминания тренера не ставятся.');
      if (!masterOffSyncRef.current) {
        masterOffSyncRef.current = true;
        try {
          void Promise.resolve(queueDueNotificationSync(0)).catch(() => undefined);
        } catch {
          /* ignore */
        }
      }
      return;
    }
    if (lastSyncedSignatureRef.current === tasksSignature) return;
    const runId = ++autoRunIdRef.current;
    let stopped = false;
    // Старое расписание сейчас будет пересобрано: до успешного результата
    // подпись не должна считать его актуальным (иначе правка «назад» потеряется).
    lastSyncedSignatureRef.current = null;
    setBusy(true);
    void (async () => {
      try {
        const res = await Promise.resolve(queueDueNotificationSync(300));
        if (stopped || !aliveRef.current || runId !== autoRunIdRef.current) return;
        if (!res) {
          setResult('Не удалось обновить напоминания. Задачи остаются в планере.');
          return;
        }
        const coach = res.coach;
        const plannedCount = coach && coach.planned > 0 ? coach.planned : planned.length;
        const scheduledCount = coach?.scheduled ?? 0;
        const hasTimed = coach?.hasTimed === true || hasTimedTasks;
        // Частичная постановка — не «полностью синхронизировано»: следующий
        // повод (правка задач/перемонтирование) попробует снова.
        if (scheduledCount >= plannedCount) lastSyncedSignatureRef.current = tasksSignature;
        if (scheduledCount > 0) {
          setResult(
            `Расписание обновлено: напоминаний ${scheduledCount}${scheduledCount < plannedCount ? ` из ${plannedCount}` : ''}.`,
          );
        } else if (plannedCount > 0) {
          setResult('Устройство не приняло напоминания (веб-сборка или нет разрешения). Задачи остаются в планере.');
        } else if (hasTimed) {
          setResult(PAST_REMINDERS_MESSAGE);
        } else {
          setResult('Задач с временем в будущем нет — напоминания сняты.');
        }
      } catch {
        if (!stopped && aliveRef.current && runId === autoRunIdRef.current) {
          setResult('Не удалось обновить напоминания. Задачи остаются в планере.');
        }
      } finally {
        if (aliveRef.current && runId === autoRunIdRef.current) setBusy(false);
      }
    })();
    return () => {
      stopped = true;
    };
  }, [isCurrentWeek, tasksSignature, reminders.enabled, masterOn, planned, hasTimedTasks]);

  const reviewCount =
    week.review.withoutPlan.length +
    week.review.lastWeekMissed.length +
    week.review.noCheckinThisWeek.length +
    week.review.comments.length;

  /**
   * После отката включённых напоминаний тренера возвращаем core его канал:
   * иначе старые web-таймеры/задачи в 690000+ остались бы снятыми, а новые
   * не пересобраны (на native задачи снова должны ставиться core, на web —
   * таймерами). Настройка уже откатана в false до вызова.
   */
  const restoreCoreChannelAfterRollback = () => {
    try {
      void Promise.resolve(queueDueNotificationSync(0)).catch(() => undefined);
    } catch {
      /* ignore */
    }
  };

  /**
   * Snooze разового напоминания задачи тренера: дата и время самой задачи не
   * меняются, откладывается только ближайшее срабатывание (`he_notify_snooze_v1`,
   * ключ `coach:<key из planCoachReminders>`). `null` — снять отложенное.
   * Снятие — чистка хранилища без гейтов мастера/канала; постановка — только
   * когда мастер и напоминания тренера включены. Ошибка квоты — честный notice.
   */
  const applyCoachSnooze = (task: CoachTask, untilMs: number | null) => {
    setSnoozeMenuFor(null);
    const focusTrigger = () => snoozeTriggerRefs.current.get(task.id)?.focus();
    const reminderKey = coachTaskReminderKey(task);
    if (!reminderKey) {
      focusTrigger();
      return;
    }
    const key = coachSnoozeKey(reminderKey);
    const storage = ls();
    if (untilMs == null) {
      const ok = clearNotifySnooze(key, storage);
      focusTrigger();
      if (!ok) {
        setSnoozeNotice(COACH_SNOOZE_QUOTA_FAIL);
        return;
      }
      setSnoozeTick((t) => t + 1);
      setSnoozeNotice('Отложенное напоминание снято');
      queueDueNotificationSync();
      return;
    }
    if (!isMasterNotificationsEnabled() || readCoachReminderSettings(ls()).enabled !== true) {
      focusTrigger();
      setSnoozeNotice(COACH_SNOOZE_OFF);
      return;
    }
    const ok = setNotifySnooze(key, untilMs, storage);
    focusTrigger();
    if (!ok) {
      setSnoozeNotice(COACH_SNOOZE_QUOTA_FAIL);
      return;
    }
    setSnoozeTick((t) => t + 1);
    const prefs = loadFeatureNotifyPrefs();
    // Показываем реальное время: если отложенное попадёт в тихие часы, ядро
    // перенесёт его на конец интервала — notice не должен врать.
    setSnoozeNotice(formatCoachSnoozeNotice(untilMs, prefs, Date.now()));
    queueDueNotificationSync();
  };

  /**
   * Откат только что записанной настройки enabled=true, если напоминания не
   * поставлены. Если хранилище не приняло false (квота), не обещаем «ничего не
   * потеряно»: настройка могла остаться включённой, и локальное состояние
   * показывает то же самое, чтобы переключатель мог её честно выключить.
   */
  const rollbackEnabledSetting = (next: CoachReminderSettings, failureMessage: string): void => {
    const off = setCoachRemindersEnabled(next, false);
    const rolledBack = writeCoachReminderSettingsChecked(ls(), off);
    if (!rolledBack) {
      if (aliveRef.current) {
        setReminders(next);
        setResult(
          'Не удалось откатить настройку напоминаний (нет места в хранилище) — напоминания могли остаться включёнными. Выключите их переключателем или освободите место и повторите.',
        );
      }
      return;
    }
    if (aliveRef.current) {
      setReminders(off);
      setResult(failureMessage);
    }
    restoreCoreChannelAfterRollback();
  };

  const toggleReminders = async () => {
    if (busy || !isCurrentWeek) return;
    toggleInProgressRef.current = true;
    setBusy(true);
    setResult(null);
    try {
      if (!reminders.enabled && !isMasterNotificationsEnabled()) {
        setMasterOn(false);
        setResult('Уведомления выключены в настройках профиля — включите мастер-переключатель.');
        return;
      }
      if (reminders.enabled) {
        const next = setCoachRemindersEnabled(reminders, false);
        if (!writeCoachReminderSettingsChecked(ls(), next)) {
          setResult(
            'Не хватило места в хранилище — настройка напоминаний не сохранена. Напоминания остались включёнными — освободите место и повторите.',
          );
          return;
        }
        setReminders(next);
        lastSyncedSignatureRef.current = null;
        onAudit?.('reminders-disabled');
        // Тренер выключил канал 730000+ — core сам снимает его диапазон и
        // пересобирает свой канал (задачи вернутся в 690000+, если включён
        // переключатель «Задачи календаря»). Успех показываем только после
        // фактической пересборки: сбой мог оставить старые напоминания.
        let res: SyncDueResult | null = null;
        try {
          res = await Promise.resolve(syncDueNotifications());
        } catch {
          res = null;
        }
        if (!aliveRef.current) return;
        if (!res || (res.coach?.scheduled ?? 0) > 0) {
          setResult('Не удалось пересобрать расписание — старые напоминания могли остаться. Повторите.');
          return;
        }
        setResult('Напоминания выключены.');
        return;
      }
      const freshPlanned = planCoachReminders(tasks, { today: remindersToday, now: Date.now() });
      if (!freshPlanned.length) {
        // Включать нечего: не пишем enabled=true и не журналируем включение,
        // иначе кнопка обещала бы напоминания, которых нет. Отдельно честно
        // говорим, когда все времена уже прошли, — это не отказ устройства.
        setResult(
          hasTimedTasks
            ? PAST_REMINDERS_MESSAGE
            : 'Нечего напоминать: у задач нет времени или даты в будущем. Укажите время в планере.',
        );
        return;
      }
      const next = setCoachRemindersEnabled(reminders, true);
      if (!writeCoachReminderSettingsChecked(ls(), next)) {
        setResult(
          'Не хватило места в хранилище — настройка напоминаний не сохранена. Напоминания не поставлены — освободите место и повторите.',
        );
        return;
      }
      setReminders(next);
      lastSyncedSignatureRef.current = null;
      let res: SyncDueResult | null = null;
      try {
        res = await Promise.resolve(syncDueNotifications());
      } catch {
        res = null;
      }
      const coach = res?.coach;
      const plannedCount = coach && coach.planned > 0 ? coach.planned : freshPlanned.length;
      const scheduledCount = coach?.scheduled ?? 0;
      const failedToSchedule = !res || scheduledCount <= 0;
      if (!aliveRef.current) {
        // Размонтировались до ответа синка: если напоминания не поставлены,
        // enabled=true не должен остаться в хранилище — иначе при следующем
        // открытии настройка обещала бы напоминания, которых нет.
        if (failedToSchedule) rollbackEnabledSetting(next, '');
        return;
      }
      if (!res) {
        // Не удалось пересчитать расписание — откатываем настройку, чтобы не
        // обещать напоминания, которых нет.
        rollbackEnabledSetting(next, 'Не удалось поставить напоминания. Задачи остаются в планере.');
        return;
      }
      if (scheduledCount <= 0) {
        // Устройство не приняло (web/нет разрешения/отказ): не оставляем
        // настройку включённой, чтобы не обещать напоминания впустую.
        rollbackEnabledSetting(
          next,
          'Устройство не приняло напоминания (веб-сборка или нет разрешения). Ничего не потеряно — задачи остаются в планере.',
        );
        return;
      }
      if (scheduledCount >= plannedCount) lastSyncedSignatureRef.current = tasksSignature;
      onAudit?.('reminders-enabled');
      setResult(
        `Поставлено напоминаний: ${scheduledCount}${scheduledCount < plannedCount ? ` из ${plannedCount}` : ''}.`,
      );
      // Core sync уже пересобрал и свой канал 690000+ (задачи-дубли не создаются).
    } catch {
      if (aliveRef.current) setResult('Не удалось поставить напоминания. Задачи остаются в планере.');
    } finally {
      toggleInProgressRef.current = false;
      if (aliveRef.current) setBusy(false);
    }
  };

  return (
    <div data-coach="week" data-week-start={week.weekStart} data-week-offset={String(weekOffset)} style={cardStyle}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 140 }}>
          <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--ink, #fff)' }}>{L('Неделя')}</div>
          <div style={{ fontSize: 11, color: colors.textMuted, fontVariantNumeric: 'tabular-nums' }}>
            {locale === 'en'
              ? `${formatProfileDate(week.weekStart, 'en', { month: 'short', day: 'numeric' })}–${formatProfileDate(week.weekEnd, 'en', { month: 'short', day: 'numeric' })}`
              : `${week.weekStart.slice(8, 10)}.${week.weekStart.slice(5, 7)}–${week.weekEnd.slice(8, 10)}.${week.weekEnd.slice(5, 7)}`}
            {' · '}
            {pick(
              locale,
              `задач: ${week.tasksTotal}, закрыто: ${week.tasksDone}`,
              `tasks: ${week.tasksTotal}, done: ${week.tasksDone}`,
            )}
          </div>
        </div>
        {isCurrentWeek ? (
          <button
            type="button"
            data-coach="reminders-toggle"
            aria-pressed={reminders.enabled}
            onClick={() => void toggleReminders()}
            disabled={busy}
            style={{
              ...ghostBtn,
              borderColor: reminders.enabled ? withAlpha(ACCENT, '66') : 'var(--border-subtle, rgba(255,255,255,0.14))',
              background: reminders.enabled ? withAlpha(ACCENT, '18') : 'var(--surface-2, rgba(255,255,255,0.05))',
              color: reminders.enabled ? ACCENT : '#fff',
              opacity: busy ? 0.6 : 1,
            }}
            title={L('Ставит разовые напоминания на дату и время задач (time или reminder)')}
          >
            {busy ? L('Ставим…') : reminders.enabled ? L('Напоминания включены') : L('Напоминать о задачах')}
          </button>
        ) : (
          <div
            data-coach="week-past-hint"
            style={{ fontSize: 10.5, color: colors.textMuted, lineHeight: 1.45, textAlign: 'right', maxWidth: 190 }}
          >
            {L('Просмотр прошлой недели · напоминания — на текущей')}
          </div>
        )}
      </div>
      <div
        data-coach="week-nav"
        style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 8, flexWrap: 'wrap' }}
      >
        <button
          type="button"
          data-coach="week-prev"
          aria-label={L('Предыдущая неделя')}
          title={L('Предыдущая неделя')}
          onClick={() => onPrevWeek?.()}
          disabled={!onPrevWeek}
          style={{
            ...weekNavBtn,
            opacity: onPrevWeek ? 1 : 0.45,
            cursor: onPrevWeek ? 'pointer' : 'default',
          }}
        >
          ←
        </button>
        <button
          type="button"
          data-coach="week-next"
          aria-label={L('Следующая неделя')}
          title={weekOffset >= 0 ? L('Текущая неделя — вперёд нельзя') : L('Следующая неделя')}
          onClick={() => onNextWeek?.()}
          disabled={weekOffset >= 0 || !onNextWeek}
          style={{
            ...weekNavBtn,
            opacity: weekOffset >= 0 || !onNextWeek ? 0.45 : 1,
            cursor: weekOffset >= 0 || !onNextWeek ? 'default' : 'pointer',
          }}
        >
          →
        </button>
        <span
          data-coach="week-relative"
          style={{ fontSize: 10.5, color: colors.textMuted, fontVariantNumeric: 'tabular-nums' }}
        >
          {weekOffset === 0
            ? L('Текущая неделя')
            : weekOffset === -1
              ? L('Прошлая неделя')
              : pick(locale, `${Math.abs(weekOffset)} нед. назад`, `${Math.abs(weekOffset)} wk ago`)}
        </span>
      </div>
      {isCurrentWeek && result && (
        <div
          data-coach="reminders-status"
          role="status"
          aria-live="polite"
          style={{ marginTop: 7, fontSize: 10.5, color: colors.textMuted, lineHeight: 1.45 }}
        >
          {L(result)}
        </div>
      )}

      {week.overdue.length > 0 && (
        <div
          data-coach="week-overdue"
          style={{
            marginTop: 10,
            borderRadius: 12,
            padding: 9,
            border: `1px solid ${withAlpha(colors.warning, '33')}`,
            background: withAlpha(colors.warning, '0c'),
          }}
        >
          <div style={{ fontSize: 10.5, fontWeight: 800, color: colors.warning }}>
            {pick(locale, `Просрочено: ${week.overdue.length}`, `Overdue: ${week.overdue.length}`)}
          </div>
          <div style={{ marginTop: 3, fontSize: 11, color: 'rgba(255,255,255,0.8)', lineHeight: 1.45 }}>
            {week.overdue
              .slice(0, 4)
              .map((t) =>
                locale === 'en'
                  ? `${t.title} (${formatProfileDate(t.date, 'en', { month: '2-digit', day: '2-digit' })})`
                  : `${t.title} (${t.date.slice(8, 10)}.${t.date.slice(5, 7)})`,
              )
              .join(' · ')}
            {week.overdue.length > 4
              ? pick(locale, ` · и ещё ${week.overdue.length - 4}`, ` · and ${week.overdue.length - 4} more`)
              : ''}
          </div>
        </div>
      )}

      <div style={{ display: 'flex', gap: 6, marginTop: 10, overflowX: 'auto', paddingBottom: 2 }}>
        {week.days.map((day) => {
          const hasSomething = day.tasks.length > 0 || day.trained.length > 0;
          const isSelected = selectedDay?.date === day.date;
          return (
            <button
              key={day.date}
              type="button"
              data-coach="week-day"
              data-today={day.isToday}
              aria-pressed={isSelected}
              aria-label={dayAriaLabel(day, locale)}
              onClick={() => setSelectedDate((prev) => (prev === day.date ? null : day.date))}
              style={{
                appearance: 'none',
                flex: '0 0 auto',
                minWidth: 92,
                minHeight: 44,
                borderRadius: 11,
                padding: '7px 8px',
                textAlign: 'left',
                fontFamily: 'inherit',
                color: 'var(--ink, #fff)',
                cursor: 'pointer',
                border: `1px solid ${
                  isSelected
                    ? withAlpha(ACCENT, 'aa')
                    : day.isToday
                      ? withAlpha(ACCENT, '66')
                      : 'rgba(255,255,255,0.09)'
                }`,
                background: isSelected
                  ? withAlpha(ACCENT, '22')
                  : day.isToday
                    ? withAlpha(ACCENT, '12')
                    : 'rgba(255,255,255,0.03)',
                opacity: !hasSomething && day.isPast ? 0.55 : 1,
              }}
            >
              <span
                style={{
                  display: 'block',
                  fontSize: 10.5,
                  fontWeight: 800,
                  color: isSelected || day.isToday ? ACCENT : colors.textMuted,
                }}
              >
                {day.label}
              </span>
              {day.tasks.length > 0 && (
                <span
                  style={{
                    display: 'block',
                    marginTop: 3,
                    fontSize: 10.5,
                    color: 'var(--ink-dim, rgba(255,255,255,0.82))',
                    lineHeight: 1.35,
                  }}
                >
                  {day.tasks.length === 1
                    ? day.tasks[0].title
                    : pick(locale, `задач: ${day.tasks.length}`, `tasks: ${day.tasks.length}`)}
                </span>
              )}
              {day.trained.length > 0 && (
                <span
                  style={{
                    display: 'block',
                    marginTop: 3,
                    fontSize: 10,
                    color: colors.textMuted,
                    lineHeight: 1.35,
                  }}
                >
                  {day.trained.length === 1
                    ? pick(
                        locale,
                        `тренировался: ${day.trained[0].athleteName}`,
                        `trained: ${day.trained[0].athleteName}`,
                      )
                    : pick(locale, `тренировались: ${day.trained.length}`, `trained: ${day.trained.length}`)}
                </span>
              )}
              {!hasSomething && (
                <span style={{ display: 'block', marginTop: 3, fontSize: 10, color: colors.textSubtle }}>—</span>
              )}
            </button>
          );
        })}
      </div>

      {selectedDay && (
        <div
          data-coach="week-selected-day"
          role="region"
          aria-label={pick(locale, `Выбранный день: ${selectedDay.label}`, `Selected day: ${selectedDay.label}`)}
          style={{
            marginTop: 10,
            borderRadius: 12,
            padding: 10,
            border: '1px solid var(--border-subtle, rgba(255,255,255,0.10))',
            background: 'rgba(255,255,255,0.03)',
          }}
        >
          <div style={{ fontSize: 11.5, fontWeight: 800, color: 'var(--ink, #fff)' }}>
            {selectedDay.label}
            {selectedDay.isToday ? pick(locale, ' · сегодня', ' · today') : ''}
          </div>
          {selectedDay.tasks.length > 0 && (
            <div style={{ marginTop: 6 }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: colors.textMuted }}>{L('Задачи')}</div>
              <div style={{ marginTop: 3, display: 'flex', flexDirection: 'column', gap: 2 }}>
                {selectedDay.tasks.map((t) => {
                  const timeLabel = taskTimeLabel(t, locale);
                  const reminderKey = coachTaskReminderKey(t);
                  const canSnooze = t.date === remindersToday && reminderKey !== null;
                  const snoozeKey = canSnooze && reminderKey ? coachSnoozeKey(reminderKey) : null;
                  const hasSnooze = Boolean(snoozeKey && snoozeMap[snoozeKey]);
                  const menuOpen = snoozeMenuFor === t.id;
                  return (
                    <div
                      key={t.id}
                      data-coach="day-task"
                      data-task-id={t.id}
                      style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.86)', lineHeight: 1.45 }}
                    >
                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 6 }}>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <b style={{ color: 'var(--ink, #fff)' }}>{t.title}</b>
                          {timeLabel ? ` · ${timeLabel}` : ''}
                          {' · '}
                          {t.done ? L('сделано') : L('открыто')}
                        </div>
                        {canSnooze && (
                          <button
                            ref={(el) => {
                              if (el) snoozeTriggerRefs.current.set(t.id, el);
                              else snoozeTriggerRefs.current.delete(t.id);
                            }}
                            type="button"
                            data-coach="day-snooze"
                            aria-label={L('Отложить напоминание')}
                            aria-haspopup="menu"
                            aria-expanded={menuOpen}
                            aria-controls={menuOpen ? `coach-snooze-menu-${t.id}` : undefined}
                            title={L('Отложить напоминание')}
                            onClick={() => setSnoozeMenuFor((cur) => (cur === t.id ? null : t.id))}
                            onKeyDown={(event) => {
                              if (event.key !== 'Enter' && event.key !== ' ' && event.key !== 'Spacebar') return;
                              event.preventDefault();
                              event.stopPropagation();
                              if (snoozeMenuFor === t.id) {
                                setSnoozeMenuFor(null);
                                return;
                              }
                              snoozeFocusFirstRef.current = true;
                              setSnoozeMenuFor(t.id);
                            }}
                            style={{
                              flexShrink: 0,
                              minHeight: 44,
                              minWidth: 44,
                              padding: '4px 8px',
                              borderRadius: 9,
                              cursor: 'pointer',
                              fontSize: 12,
                              fontWeight: 800,
                              border: `1px solid ${menuOpen ? withAlpha(ACCENT, '88') : 'var(--border-subtle, rgba(255,255,255,0.12))'}`,
                              background: menuOpen ? withAlpha(ACCENT, '22') : 'transparent',
                              color: menuOpen ? '#fff' : colors.textMuted,
                            }}
                          >
                            <NativeIcon name="clock" size={14} />
                          </button>
                        )}
                      </div>
                      {canSnooze && menuOpen && (
                        <div
                          ref={snoozeMenuRef}
                          id={`coach-snooze-menu-${t.id}`}
                          data-coach="day-snooze-menu"
                          role="menu"
                          aria-label={L('Отложить напоминание')}
                          style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}
                        >
                          {(
                            [
                              ['day-snooze-1h', '+1 час', 60 * 60 * 1000],
                              ['day-snooze-3h', '+3 часа', 3 * 60 * 60 * 1000],
                            ] as const
                          ).map(([tag, label, delta]) => (
                            <button
                              key={tag}
                              type="button"
                              role="menuitem"
                              data-coach={tag}
                              onClick={() => {
                                const now = Date.now();
                                applyCoachSnooze(t, coachSnoozeBaseMs(t, now) + delta);
                              }}
                              style={{ ...ghostBtn, minWidth: 44, minHeight: 44, padding: '2px 10px', fontSize: 11.5 }}
                            >
                              {L(label)}
                            </button>
                          ))}
                          <button
                            type="button"
                            role="menuitem"
                            data-coach="day-snooze-morning"
                            onClick={() => {
                              const now = Date.now();
                              applyCoachSnooze(t, nextMorningMs(coachSnoozeBaseMs(t, now)));
                            }}
                            style={{ ...ghostBtn, minWidth: 44, minHeight: 44, padding: '2px 10px', fontSize: 11.5 }}
                          >
                            {L('До утра (09:00)')}
                          </button>
                          {hasSnooze ? (
                            <button
                              type="button"
                              role="menuitem"
                              data-coach="day-snooze-clear"
                              onClick={() => applyCoachSnooze(t, null)}
                              style={{ ...ghostBtn, minWidth: 44, minHeight: 44, padding: '2px 10px', fontSize: 11.5 }}
                            >
                              {L('Сбросить отложенное')}
                            </button>
                          ) : null}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          {snoozeNotice && (
            <div
              data-coach="day-snooze-notice"
              role="status"
              aria-live="polite"
              style={{ marginTop: 6, fontSize: 10.5, color: colors.textMuted, lineHeight: 1.45 }}
            >
              {localizeSnooze(snoozeNotice)}
            </div>
          )}
          {selectedDay.trained.length > 0 && (
            <div style={{ marginTop: 6 }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: colors.textMuted }}>{L('Тренировались')}</div>
              <div style={{ marginTop: 3, fontSize: 11.5, color: 'rgba(255,255,255,0.86)', lineHeight: 1.45 }}>
                {selectedDay.trained.map((a) => a.athleteName).join(', ')}
              </div>
            </div>
          )}
          {selectedDay.tasks.length === 0 && selectedDay.trained.length === 0 && (
            <div style={{ marginTop: 6, fontSize: 11.5, color: colors.textMuted }}>{L('На этот день ничего нет')}</div>
          )}
        </div>
      )}

      <div data-coach="week-review" style={{ marginTop: 4 }}>
        <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--ink, #fff)', marginTop: 8 }}>
          {L('Обзор недели')}
          {reviewCount > 0 ? ` · ${reviewCount}` : ''}
        </div>
        {reviewCount === 0 ? (
          <div style={{ fontSize: 10.5, color: colors.textMuted, marginTop: 4 }}>{L('Поводов нет.')}</div>
        ) : (
          <>
            {week.review.lastWeekMissed.length > 0 && (
              <WeekNote title={L('Прошлая неделя не выполнена')} tone="warn">
                {week.review.lastWeekMissed.slice(0, 6).map((x) => (
                  <button
                    key={x.athleteId}
                    type="button"
                    data-coach="review-athlete"
                    onClick={() => onSelectAthlete?.(x.athleteId, x.athleteName)}
                    style={linkBtn}
                  >
                    <b style={{ color: 'var(--ink, #fff)' }}>{x.athleteName}</b> —{' '}
                    {pick(locale, `${x.done} из ${x.planned}`, `${x.done} of ${x.planned}`)}
                  </button>
                ))}
              </WeekNote>
            )}
            {week.review.withoutPlan.length > 0 && (
              <WeekNote title={L('Нет программы')}>
                {week.review.withoutPlan.slice(0, 6).map((x) => (
                  <button
                    key={x.athleteId}
                    type="button"
                    data-coach="review-athlete"
                    onClick={() => onSelectAthlete?.(x.athleteId, x.athleteName)}
                    style={linkBtn}
                  >
                    {x.athleteName}
                  </button>
                ))}
              </WeekNote>
            )}
            {week.review.noCheckinThisWeek.length > 0 && (
              <WeekNote title={L('Чек-ина нет на этой неделе')}>
                {week.review.noCheckinThisWeek.slice(0, 6).map((x) => (
                  <button
                    key={x.athleteId}
                    type="button"
                    data-coach="review-athlete"
                    onClick={() => onSelectAthlete?.(x.athleteId, x.athleteName)}
                    style={linkBtn}
                  >
                    {pick(
                      locale,
                      `${x.athleteName} — последний ${x.lastCheckin.slice(8, 10)}.${x.lastCheckin.slice(5, 7)}`,
                      `${x.athleteName} — last ${formatProfileDate(x.lastCheckin, 'en', { month: '2-digit', day: '2-digit' })}`,
                    )}
                  </button>
                ))}
              </WeekNote>
            )}
            {week.review.comments.length > 0 && (
              <WeekNote title={L('Комментарии к неделе')}>
                {week.review.comments.slice(0, 6).map((c) => (
                  <div
                    key={`${c.athleteId}:${c.body}`}
                    style={{ fontSize: 11, color: 'rgba(255,255,255,0.8)', lineHeight: 1.45 }}
                  >
                    <b style={{ color: 'var(--ink, #fff)' }}>{c.athleteName}:</b> {c.body}
                  </div>
                ))}
              </WeekNote>
            )}
          </>
        )}
      </div>
    </div>
  );
}
