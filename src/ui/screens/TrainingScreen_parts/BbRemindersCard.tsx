/**
 * BbRemindersCard.tsx — D-10 (2026-12-21): напоминания ББ-авто из плана.
 * APK: локальные уведомления (фон); Windows desktop: планировщик Windows;
 * web: превью расписания.
 * Напоминания — помощник, не медицинская рекомендация; время условное.
 */
import React, { useMemo, useState } from 'react';
import { isDesktopApp } from '../../../core/app-platform';
import { isQuietActive, loadQuietHoursPrefs } from '../../../core/quiet-hours';
import {
  buildBBReminderPlan,
  cancelBBReminders,
  syncBBReminders,
  type BBReminder,
  type BBSyncRemindersResult,
} from '../../../engines/bb/bb-reminders.engine';

export interface BbRemindersCardProps {
  plan: any;
  syncImpl?: typeof syncBBReminders;
  cancelImpl?: typeof cancelBBReminders;
}

const KIND_RU: Record<BBReminder['kind'], string> = {
  workout: 'Тренировка',
  weekly_checkin: 'Чек-ин',
};

function shortTime(atISO: string): string {
  return atISO.length >= 16 ? atISO.slice(11, 16) : '';
}

function statusText(res: BBSyncRemindersResult): string {
  if (res.status === 'scheduled') return `Запланировано: ${res.scheduled}`;
  if (res.status === 'denied') return res.note || 'Разрешение на уведомления не выдано — включите в настройках';
  if (res.status === 'error') return res.note || 'Не удалось запланировать напоминания';
  if (res.status === 'preview') return res.note || 'Превью расписания';
  return res.note || 'Локальные уведомления недоступны';
}

const CARD_STYLE: React.CSSProperties = {
  marginTop: 10,
  padding: 12,
  borderRadius: 14,
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
  background: 'var(--surface-subtle, rgba(255,255,255,0.03))',
  color: 'var(--text, #fff)',
};
const BTN_STYLE: React.CSSProperties = {
  minHeight: 44,
  padding: '8px 12px',
  borderRadius: 10,
  border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
  background: 'var(--surface-subtle, rgba(255,255,255,0.04))',
  color: 'var(--text, #fff)',
  fontSize: 12,
  fontWeight: 700,
  cursor: 'pointer',
};

export const BbRemindersCard: React.FC<BbRemindersCardProps> = ({ plan, syncImpl, cancelImpl }) => {
  const desktop = isDesktopApp();
  const reminders = useMemo(() => {
    try {
      return buildBBReminderPlan(plan);
    } catch {
      return [];
    }
  }, [plan]);
  const [status, setStatus] = useState<BBSyncRemindersResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [cancelMsg, setCancelMsg] = useState<string | null>(null);
  const quiet = loadQuietHoursPrefs();
  const quietNote = isQuietActive(quiet)
    ? ` Тихие часы ${quiet.quietStart}–${quiet.quietEnd}: срабатывания в окне перенесены на ${quiet.quietEnd}.`
    : '';

  const onEnable = async () => {
    if (!plan || busy) return;
    setBusy(true);
    setCancelMsg(null);
    try {
      const fn = syncImpl ?? syncBBReminders;
      const res = await fn(plan);
      setStatus(res);
    } catch {
      setStatus({
        status: 'error',
        scheduled: 0,
        ids: [],
        note: 'Не удалось включить напоминания (ошибка)',
        reminders,
      });
    } finally {
      setBusy(false);
    }
  };

  const onDisable = async () => {
    if (busy) return;
    setBusy(true);
    setStatus(null);
    try {
      const fn = cancelImpl ?? cancelBBReminders;
      const res = await fn();
      setCancelMsg(res.cancelled > 0 ? `Отменено: ${res.cancelled}` : 'Активных напоминаний нет');
    } catch {
      setCancelMsg('Не удалось отменить напоминания');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div data-bb="reminders-card" style={CARD_STYLE}>
      <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--accent, #00e68a)', marginBottom: 6 }}>
        ⏰ Напоминания из плана ({reminders.length})
      </div>
      <div
        style={{
          fontSize: 11,
          color: 'var(--text-dim, rgba(255,255,255,0.78))',
          lineHeight: 1.45,
          marginBottom: 8,
        }}
      >
        {desktop
          ? 'Тренировки — в 18:00, недельный чек-ин — в конце недели в 09:00 (время условное). На Windows — локальные уведомления через планировщик Windows (приходят в фоне, в т.ч. при закрытом приложении). Напоминания — помощник, не медицинская рекомендация.'
          : 'Тренировки — в 18:00, недельный чек-ин — в конце недели в 09:00 (время условное). В APK — локальные уведомления, в веб — превью расписания. Напоминания — помощник, не медицинская рекомендация.'}
        {quietNote}
      </div>

      {reminders.length === 0 ? (
        <div data-bb="reminders-empty" style={{ fontSize: 11, color: 'var(--text-dim, rgba(255,255,255,0.72))' }}>
          Нет будущих напоминаний в горизонте 21 день — проверьте дату старта плана.
        </div>
      ) : (
        <div
          role="list"
          aria-label="Ближайшие напоминания ББ-плана"
          style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 8 }}
        >
          {reminders.slice(0, 8).map((r) => (
            <div
              key={r.id}
              role="listitem"
              data-bb-reminder-id={r.id}
              data-bb-reminder-kind={r.kind}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                flexWrap: 'wrap',
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                borderRadius: 10,
                padding: '8px 10px',
                background: 'var(--surface, rgba(0,0,0,0.18))',
                fontSize: 11,
                lineHeight: 1.4,
              }}
            >
              <span style={{ fontWeight: 700, color: 'var(--accent, #00e68a)' }}>
                {r.dateISO} · {shortTime(r.atISO)}
              </span>
              <span style={{ flex: 1, minWidth: 120, fontWeight: 700 }}>{r.title}</span>
              <span
                style={{
                  fontSize: 10,
                  padding: '2px 6px',
                  borderRadius: 4,
                  background: 'var(--surface-subtle, rgba(255,255,255,0.06))',
                  color: 'var(--text-dim, rgba(255,255,255,0.78))',
                }}
              >
                {KIND_RU[r.kind]}
              </span>
            </div>
          ))}
          {reminders.length > 8 && (
            <div style={{ fontSize: 10.5, color: 'var(--text-dim, rgba(255,255,255,0.66))' }}>
              Показаны 8 из {reminders.length} — обновите после сдвига старта плана.
            </div>
          )}
        </div>
      )}

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button
          type="button"
          data-bb="reminders-enable"
          onClick={() => void onEnable()}
          disabled={!plan || busy}
          style={{ ...BTN_STYLE, opacity: !plan || busy ? 0.5 : 1, borderColor: 'var(--accent, #00e68a)' }}
        >
          Включить напоминания
        </button>
        <button
          type="button"
          data-bb="reminders-disable"
          onClick={() => void onDisable()}
          disabled={busy}
          style={{ ...BTN_STYLE, opacity: busy ? 0.5 : 1 }}
        >
          Выключить
        </button>
      </div>

      {status && (
        <div
          data-bb-reminders-status={status.status}
          role="status"
          aria-live="polite"
          style={{ fontSize: 11, color: 'var(--text, #fff)', lineHeight: 1.45, marginTop: 6 }}
        >
          {statusText(status)}
        </div>
      )}
      {cancelMsg && (
        <div
          data-bb-reminders-cancel
          role="status"
          aria-live="polite"
          style={{ fontSize: 10.5, color: 'var(--text-dim, rgba(255,255,255,0.7))', lineHeight: 1.45, marginTop: 4 }}
        >
          {cancelMsg}
        </div>
      )}
    </div>
  );
};

export default BbRemindersCard;
