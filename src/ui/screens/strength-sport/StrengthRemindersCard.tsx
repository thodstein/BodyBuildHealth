/**
 * StrengthRemindersCard.tsx — напоминания о тренировках/старте/взвешивании (P2).
 * APK: локальные уведомления (фон); web/TG: превью + календарь/.ics.
 * Напоминания — помощник, не медицинская рекомендация; время условное.
 */
import React from 'react';
import type { StrengthSportPlan } from '../../../engines/strength-sport/strength-sport.types';
import {
  buildSSReminderPlan,
  cancelSSReminders,
  syncSSReminders,
  type SSReminder,
  type SSSyncRemindersResult,
} from '../../../engines/strength-sport/strength-sport-reminders.engine';
import { SectionCard, Badge, InfoBanner, Highlight, TEXT_3, BTN_SMALL } from './StrengthUI';

export interface StrengthRemindersCardProps {
  plan: StrengthSportPlan | null;
  syncImpl?: typeof syncSSReminders;
}

const KIND_RU: Record<SSReminder['kind'], string> = {
  session: 'Тренировка',
  weigh_in: 'Взвешивание',
  competition: 'Старт',
};

function shortTime(atISO: string): string {
  return atISO.length >= 16 ? atISO.slice(11, 16) : '';
}

function statusText(res: SSSyncRemindersResult): string {
  if (res.status === 'scheduled') return `Запланировано: ${res.scheduled}`;
  if (res.status === 'denied') return res.note || 'Разрешение на уведомления не выдано — включите в настройках';
  if (res.status === 'error') return res.note || 'Не удалось запланировать напоминания';
  if (res.status === 'preview') return res.note || 'Превью расписания';
  return res.note || 'Локальные уведомления недоступны';
}

export const StrengthRemindersCard: React.FC<StrengthRemindersCardProps> = ({ plan, syncImpl }) => {
  const reminders = React.useMemo(() => buildSSReminderPlan(plan), [plan]);
  const [status, setStatus] = React.useState<SSSyncRemindersResult | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [cancelMsg, setCancelMsg] = React.useState<string | null>(null);

  const onEnable = async () => {
    if (!plan || busy) return;
    setBusy(true);
    setCancelMsg(null);
    try {
      const fn = syncImpl ?? syncSSReminders;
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
      const res = await cancelSSReminders();
      setCancelMsg(res.cancelled > 0 ? `Отменено: ${res.cancelled}` : 'Активных напоминаний нет');
    } catch {
      setCancelMsg('Не удалось отменить напоминания');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div data-ss="reminders-card">
      <SectionCard
        icon="⏰"
        title="Напоминания"
        subtitle="локальные уведомления (APK) · превью расписания в веб"
        collapsible
        lazyBody
        defaultOpen={false}
        summary={`${reminders.length} напоминаний`}
      >
        {reminders.length === 0 ? (
          <div data-reminders-empty style={{ fontSize: 12, color: TEXT_3, lineHeight: 1.45 }}>
            Нет будущих напоминаний в горизонте 21 дн. Напоминания — помощник, не медицинская рекомендация.
          </div>
        ) : (
          <div
            style={{ display: 'flex', flexDirection: 'column', gap: 6 }}
            role="list"
            aria-label="Ближайшие напоминания"
          >
            {reminders.slice(0, 8).map((r) => (
              <div
                key={r.id}
                role="listitem"
                data-reminder-id={r.id}
                data-reminder-kind={r.kind}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  flexWrap: 'wrap',
                  border: '0.5px solid rgba(84,84,88,0.34)',
                  borderRadius: 12,
                  padding: '8px 10px',
                  background: 'rgba(58,58,60,0.30)',
                  fontSize: 12,
                  color: '#fff',
                  lineHeight: 1.4,
                }}
              >
                <Highlight>{`${r.dateISO} · ${shortTime(r.atISO)}`}</Highlight>
                <span style={{ flex: 1, minWidth: 120, fontWeight: 700 }}>{r.title}</span>
                <Badge>{KIND_RU[r.kind] ?? r.kind}</Badge>
              </div>
            ))}
            {reminders.length > 8 && (
              <div style={{ fontSize: 11, color: TEXT_3, lineHeight: 1.45 }}>
                Показаны 8 из {reminders.length} — полный список в календаре и .ics.
              </div>
            )}
          </div>
        )}

        <InfoBanner tone="info">
          В APK — локальные уведомления (приходят в фоне). В веб/TG напоминания не отправляются — используйте календарь
          и .ics. Время тренировок 09:00/18:00, старта 09:00, взвешивания 07:00 — условное, уточните расписание.
          Напоминания — помощник, не медицинская рекомендация.
        </InfoBanner>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            data-ss="reminders-enable"
            onClick={() => void onEnable()}
            disabled={!plan || busy}
            style={{ ...BTN_SMALL, minHeight: 44, opacity: !plan || busy ? 0.5 : 1 }}
          >
            Включить напоминания
          </button>
          <button
            type="button"
            data-ss="reminders-disable"
            onClick={() => void onDisable()}
            disabled={busy}
            style={{
              ...BTN_SMALL,
              minHeight: 44,
              background: 'rgba(255,255,255,0.06)',
              color: '#fff',
              opacity: busy ? 0.5 : 1,
            }}
          >
            Выключить
          </button>
        </div>

        {status && (
          <div
            data-reminders-status={status.status}
            role="status"
            aria-live="polite"
            style={{ fontSize: 12, color: '#fff', lineHeight: 1.45 }}
          >
            {statusText(status)}
          </div>
        )}
        {cancelMsg && (
          <div
            data-reminders-cancel
            role="status"
            aria-live="polite"
            style={{ fontSize: 11, color: TEXT_3, lineHeight: 1.45 }}
          >
            {cancelMsg}
          </div>
        )}
      </SectionCard>
    </div>
  );
};
