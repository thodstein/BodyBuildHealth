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
import type { CoachWeek, PlannedCoachReminder } from '../../../engines/coach/coach-week.engine';
import { planCoachReminders } from '../../../engines/coach/coach-week.engine';
import {
  readCoachReminderSettings,
  setCoachRemindersEnabled,
  writeCoachReminderSettings,
} from '../../../engines/coach/coach-reminders.engine';
import { isMasterNotificationsEnabled } from '../../../core/notifications';

const ACCENT = '#22d3ee';

interface CoachWeekViewProps {
  week: CoachWeek;
  /** Задачи (для напоминаний) — тот же массив, что в неделе. */
  tasks: readonly import('../../../engines/coach/coach-planner.engine').CoachTask[];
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

/** Стабильный диапазон id, чтобы повторная запись заменяла старые напоминания. */
const REMINDER_ID_BASE = 730_000;
/** Полный фиксированный диапазон: снимаем его целиком, а не только текущие задачи. */
const REMINDER_IDs = Array.from({ length: 50 }, (_, i) => REMINDER_ID_BASE + i);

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

export function CoachWeekView({ week, tasks, onSelectAthlete, onAudit }: CoachWeekViewProps) {
  const [reminders, setReminders] = useState(() => readCoachReminderSettings(ls()));
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const busyRef = useRef(false);
  busyRef.current = busy;
  const lastSyncedSignatureRef = useRef<string | null>(null);

  const today = week.days.find((d) => d.isToday)?.date ?? week.weekStart;
  const planned = useMemo(() => planCoachReminders(tasks, { today }), [tasks, today]);
  // Подпись набора задач: меняется при правке/закрытии/удалении — тогда
  // включённые напоминания пересобираются, чтобы старые не висели.
  const tasksSignature = useMemo(
    () => JSON.stringify(tasks.map((t) => [t.id, t.date, t.time ?? '', t.reminder ?? '', t.title, t.done])),
    [tasks],
  );

  const scheduleOneShots = async (
    bridge: typeof import('../../../core/native-bridge'),
    items: readonly PlannedCoachReminder[],
  ): Promise<number> => {
    let n = 0;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const ok = await bridge.scheduleLocalNotificationAt(REMINDER_ID_BASE + i, item.title, item.body, item.atMs);
      if (ok) n += 1;
    }
    return n;
  };

  // Пока напоминания включены, правка планера пересобирает расписание
  // (debounce схлопывает серию изменений в один пересчёт).
  useEffect(() => {
    if (!reminders.enabled) {
      lastSyncedSignatureRef.current = null;
      return;
    }
    if (lastSyncedSignatureRef.current === tasksSignature) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const attempt = () => {
      if (stopped) return;
      // Правка могла прийти во время другой пересборки: не выходим молча
      // (иначе она никогда не перепланировалась бы), а ждём освобождения и
      // повторяем с актуальным набором задач этого эффекта.
      if (busyRef.current) {
        timer = setTimeout(attempt, 250);
        return;
      }
      busyRef.current = true;
      setBusy(true);
      void (async () => {
        try {
          const bridge = await import('../../../core/native-bridge');
          await bridge.cancelScheduledReminders(REMINDER_IDs);
          const n = await scheduleOneShots(bridge, planned);
          if (stopped) return;
          lastSyncedSignatureRef.current = tasksSignature;
          setResult(
            n > 0
              ? `Расписание обновлено: напоминаний ${n}${n < planned.length ? ` из ${planned.length}` : ''}.`
              : 'Задач с временем в будущем нет — напоминания сняты.',
          );
        } catch {
          if (!stopped) setResult('Не удалось обновить напоминания. Задачи остаются в планере.');
        } finally {
          busyRef.current = false;
          if (!stopped) setBusy(false);
        }
      })();
    };
    timer = setTimeout(attempt, 300);
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
  }, [tasksSignature, reminders.enabled, planned]);

  const reviewCount =
    week.review.withoutPlan.length +
    week.review.lastWeekMissed.length +
    week.review.noCheckinThisWeek.length +
    week.review.comments.length;

  const toggleReminders = async () => {
    if (busy) return;
    setBusy(true);
    setResult(null);
    try {
      if (!reminders.enabled && !isMasterNotificationsEnabled()) {
        setResult('Уведомления выключены в настройках профиля — включите мастер-переключатель.');
        return;
      }
      if (reminders.enabled) {
        const bridge = await import('../../../core/native-bridge');
        // Гасим весь диапазон id: если задачи удалили, их старые напоминания
        // остались бы в системе, потому что текущая длина списка меньше.
        await bridge.cancelScheduledReminders(REMINDER_IDs);
        const next = setCoachRemindersEnabled(reminders, false);
        writeCoachReminderSettings(ls(), next);
        setReminders(next);
        lastSyncedSignatureRef.current = null;
        onAudit?.('reminders-disabled');
        setResult('Напоминания выключены.');
        return;
      }
      if (!planned.length) {
        // Включать нечего: не пишем enabled=true и не журналируем включение,
        // иначе кнопка обещала бы напоминания, которых нет.
        setResult('Нечего напоминать: у задач нет времени или даты в будущем. Укажите время в планере.');
        return;
      }
      const bridge = await import('../../../core/native-bridge');
      // Сначала снимаем прежние (весь диапазон), чтобы не копились дубли.
      await bridge.cancelScheduledReminders(REMINDER_IDs);
      // Разовое напоминание на дату+время задачи, а не еженедельный повтор:
      // задача на 05.11 не должна звенеть каждую неделю.
      const n = await scheduleOneShots(bridge, planned);
      if (n <= 0) {
        setResult(
          'Устройство не приняло напоминания (веб-сборка или нет разрешения). Ничего не потеряно — задачи остаются в планере.',
        );
        return;
      }
      const next = setCoachRemindersEnabled(reminders, true);
      writeCoachReminderSettings(ls(), next);
      setReminders(next);
      lastSyncedSignatureRef.current = tasksSignature;
      onAudit?.('reminders-enabled');
      setResult(`Поставлено напоминаний: ${n}${n < planned.length ? ` из ${planned.length}` : ''}.`);
    } catch {
      setResult('Не удалось поставить напоминания. Задачи остаются в планере.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div data-coach="week" style={cardStyle}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 140 }}>
          <div style={{ fontSize: 13.5, fontWeight: 800, color: '#fff' }}>Неделя</div>
          <div style={{ fontSize: 11, color: colors.textMuted, fontVariantNumeric: 'tabular-nums' }}>
            {week.weekStart.slice(8, 10)}.{week.weekStart.slice(5, 7)}–{week.weekEnd.slice(8, 10)}.
            {week.weekEnd.slice(5, 7)}
            {' · '}задач: {week.tasksTotal}, закрыто: {week.tasksDone}
          </div>
        </div>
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
      </div>
      {result && (
        <div
          data-coach="reminders-status"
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
          return (
            <div
              key={day.date}
              data-coach="week-day"
              data-today={day.isToday}
              style={{
                flex: '0 0 auto',
                minWidth: 92,
                borderRadius: 11,
                padding: '7px 8px',
                border: `1px solid ${day.isToday ? withAlpha(ACCENT, '66') : 'rgba(255,255,255,0.09)'}`,
                background: day.isToday ? withAlpha(ACCENT, '12') : 'rgba(255,255,255,0.03)',
                opacity: !hasSomething && day.isPast ? 0.55 : 1,
              }}
            >
              <div style={{ fontSize: 10.5, fontWeight: 800, color: day.isToday ? ACCENT : colors.textMuted }}>
                {day.label}
              </div>
              {day.tasks.length > 0 && (
                <div style={{ marginTop: 3, fontSize: 10.5, color: 'rgba(255,255,255,0.82)', lineHeight: 1.35 }}>
                  {day.tasks.length === 1 ? day.tasks[0].title : `задач: ${day.tasks.length}`}
                </div>
              )}
              {day.trained.length > 0 && (
                <div style={{ marginTop: 3, fontSize: 10, color: colors.textMuted, lineHeight: 1.35 }}>
                  {day.trained.length === 1
                    ? `тренировался: ${day.trained[0].athleteName}`
                    : `тренировались: ${day.trained.length}`}
                </div>
              )}
              {!hasSomething && <div style={{ marginTop: 3, fontSize: 10, color: colors.textSubtle }}>—</div>}
            </div>
          );
        })}
      </div>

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

/** localStorage, но без исключений в приватном режиме/при переполнении. */
function ls(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}
