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
import { planCoachReminders } from '../../../engines/coach/coach-week.engine';
import {
  readCoachReminderSettings,
  setCoachRemindersEnabled,
  writeCoachReminderSettingsChecked,
  type CoachReminderSettings,
} from '../../../engines/coach/coach-reminders.engine';
import type { SyncDueResult } from '../../../core/notifications';
import {
  isMasterNotificationsEnabled,
  queueDueNotificationSync,
  syncDueNotifications,
} from '../../../core/notifications';
import { localIsoDate } from '../../../core/local-date';

const ACCENT = '#22d3ee';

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
  background: 'linear-gradient(160deg, rgba(255,255,255,0.055), rgba(255,255,255,0.02))',
  border: '1px solid rgba(255,255,255,0.10)',
  borderRadius: 16,
  padding: 14,
};

const ghostBtn: React.CSSProperties = {
  appearance: 'none',
  border: '1px solid rgba(255,255,255,0.14)',
  background: 'rgba(255,255,255,0.05)',
  color: '#fff',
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
function taskTimeLabel(task: { time?: string | null; reminder?: string | null }): string {
  const time = String(task.time ?? '').trim();
  const reminder = String(task.reminder ?? '').trim();
  if (time && reminder && reminder !== time) return `${time} · напоминание ${reminder}`;
  if (time) return time;
  if (reminder) return `напоминание ${reminder}`;
  return '';
}

function dayAriaLabel(day: CoachWeekDay): string {
  const parts = [day.label];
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
  const [reminders, setReminders] = useState(() => readCoachReminderSettings(ls()));
  const [masterOn, setMasterOn] = useState(() => isMasterNotificationsEnabled());
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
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
          <div style={{ fontSize: 13.5, fontWeight: 800, color: '#fff' }}>Неделя</div>
          <div style={{ fontSize: 11, color: colors.textMuted, fontVariantNumeric: 'tabular-nums' }}>
            {week.weekStart.slice(8, 10)}.{week.weekStart.slice(5, 7)}–{week.weekEnd.slice(8, 10)}.
            {week.weekEnd.slice(5, 7)}
            {' · '}задач: {week.tasksTotal}, закрыто: {week.tasksDone}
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
              borderColor: reminders.enabled ? withAlpha(ACCENT, '66') : 'rgba(255,255,255,0.14)',
              background: reminders.enabled ? withAlpha(ACCENT, '18') : 'rgba(255,255,255,0.05)',
              color: reminders.enabled ? ACCENT : '#fff',
              opacity: busy ? 0.6 : 1,
            }}
            title="Ставит разовые напоминания на дату и время задач (time или reminder)"
          >
            {busy ? 'Ставим…' : reminders.enabled ? 'Напоминания включены' : 'Напоминать о задачах'}
          </button>
        ) : (
          <div
            data-coach="week-past-hint"
            style={{ fontSize: 10.5, color: colors.textMuted, lineHeight: 1.45, textAlign: 'right', maxWidth: 190 }}
          >
            Просмотр прошлой недели · напоминания — на текущей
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
          aria-label="Предыдущая неделя"
          title="Предыдущая неделя"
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
          aria-label="Следующая неделя"
          title={weekOffset >= 0 ? 'Текущая неделя — вперёд нельзя' : 'Следующая неделя'}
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
            ? 'Текущая неделя'
            : weekOffset === -1
              ? 'Прошлая неделя'
              : `${Math.abs(weekOffset)} нед. назад`}
        </span>
      </div>
      {isCurrentWeek && result && (
        <div
          data-coach="reminders-status"
          role="status"
          aria-live="polite"
          style={{ marginTop: 7, fontSize: 10.5, color: colors.textMuted, lineHeight: 1.45 }}
        >
          {result}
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
            Просрочено: {week.overdue.length}
          </div>
          <div style={{ marginTop: 3, fontSize: 11, color: 'rgba(255,255,255,0.8)', lineHeight: 1.45 }}>
            {week.overdue
              .slice(0, 4)
              .map((t) => `${t.title} (${t.date.slice(8, 10)}.${t.date.slice(5, 7)})`)
              .join(' · ')}
            {week.overdue.length > 4 ? ` · и ещё ${week.overdue.length - 4}` : ''}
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
              aria-label={dayAriaLabel(day)}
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
                color: '#fff',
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
                    color: 'rgba(255,255,255,0.82)',
                    lineHeight: 1.35,
                  }}
                >
                  {day.tasks.length === 1 ? day.tasks[0].title : `задач: ${day.tasks.length}`}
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
                    ? `тренировался: ${day.trained[0].athleteName}`
                    : `тренировались: ${day.trained.length}`}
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
          aria-label={`Выбранный день: ${selectedDay.label}`}
          style={{
            marginTop: 10,
            borderRadius: 12,
            padding: 10,
            border: '1px solid rgba(255,255,255,0.10)',
            background: 'rgba(255,255,255,0.03)',
          }}
        >
          <div style={{ fontSize: 11.5, fontWeight: 800, color: '#fff' }}>
            {selectedDay.label}
            {selectedDay.isToday ? ' · сегодня' : ''}
          </div>
          {selectedDay.tasks.length > 0 && (
            <div style={{ marginTop: 6 }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: colors.textMuted }}>Задачи</div>
              <div style={{ marginTop: 3, display: 'flex', flexDirection: 'column', gap: 2 }}>
                {selectedDay.tasks.map((t) => {
                  const timeLabel = taskTimeLabel(t);
                  return (
                    <div key={t.id} style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.86)', lineHeight: 1.45 }}>
                      <b style={{ color: '#fff' }}>{t.title}</b>
                      {timeLabel ? ` · ${timeLabel}` : ''}
                      {' · '}
                      {t.done ? 'сделано' : 'открыто'}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          {selectedDay.trained.length > 0 && (
            <div style={{ marginTop: 6 }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: colors.textMuted }}>Тренировались</div>
              <div style={{ marginTop: 3, fontSize: 11.5, color: 'rgba(255,255,255,0.86)', lineHeight: 1.45 }}>
                {selectedDay.trained.map((a) => a.athleteName).join(', ')}
              </div>
            </div>
          )}
          {selectedDay.tasks.length === 0 && selectedDay.trained.length === 0 && (
            <div style={{ marginTop: 6, fontSize: 11.5, color: colors.textMuted }}>На этот день ничего нет</div>
          )}
        </div>
      )}

      <div data-coach="week-review" style={{ marginTop: 4 }}>
        <div style={{ fontSize: 11, fontWeight: 800, color: '#fff', marginTop: 8 }}>
          Обзор недели{reviewCount > 0 ? ` · ${reviewCount}` : ''}
        </div>
        {reviewCount === 0 ? (
          <div style={{ fontSize: 10.5, color: colors.textMuted, marginTop: 4 }}>Поводов нет.</div>
        ) : (
          <>
            {week.review.lastWeekMissed.length > 0 && (
              <WeekNote title="Прошлая неделя не выполнена" tone="warn">
                {week.review.lastWeekMissed.slice(0, 6).map((x) => (
                  <button
                    key={x.athleteId}
                    type="button"
                    data-coach="review-athlete"
                    onClick={() => onSelectAthlete?.(x.athleteId, x.athleteName)}
                    style={linkBtn}
                  >
                    <b style={{ color: '#fff' }}>{x.athleteName}</b> — {x.done} из {x.planned}
                  </button>
                ))}
              </WeekNote>
            )}
            {week.review.withoutPlan.length > 0 && (
              <WeekNote title="Нет программы">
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
              <WeekNote title="Чек-ина нет на этой неделе">
                {week.review.noCheckinThisWeek.slice(0, 6).map((x) => (
                  <button
                    key={x.athleteId}
                    type="button"
                    data-coach="review-athlete"
                    onClick={() => onSelectAthlete?.(x.athleteId, x.athleteName)}
                    style={linkBtn}
                  >
                    {x.athleteName} — последний {x.lastCheckin.slice(8, 10)}.{x.lastCheckin.slice(5, 7)}
                  </button>
                ))}
              </WeekNote>
            )}
            {week.review.comments.length > 0 && (
              <WeekNote title="Комментарии к неделе">
                {week.review.comments.slice(0, 6).map((c) => (
                  <div
                    key={`${c.athleteId}:${c.body}`}
                    style={{ fontSize: 11, color: 'rgba(255,255,255,0.8)', lineHeight: 1.45 }}
                  >
                    <b style={{ color: '#fff' }}>{c.athleteName}:</b> {c.body}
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
