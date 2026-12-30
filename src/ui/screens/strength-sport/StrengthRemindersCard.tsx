/**
 * StrengthRemindersCard.tsx — напоминания о тренировках/старте/взвешивании (P2).
 * APK: локальные уведомления (фон); Windows desktop: локальные уведомления
 * Windows (фон, в т.ч. при закрытом приложении); web/TG: превью + календарь/.ics.
 * Напоминания — помощник, не медицинская рекомендация; время условное.
 */
import React from 'react';
import { isDesktopApp } from '../../../core/app-platform';
import { isQuietActive, loadQuietHoursPrefs } from '../../../core/quiet-hours';
import type { StrengthSportPlan } from '../../../engines/strength-sport/strength-sport.types';
import {
  buildSSReminderPlan,
  cancelSSReminders,
  syncSSReminders,
  type SSReminder,
  type SSSyncRemindersResult,
} from '../../../engines/strength-sport/strength-sport-reminders.engine';
import { SectionCard, Badge, InfoBanner, Highlight, TEXT_3, BTN_SMALL } from './StrengthUI';
import { useSsT } from './strength-sport-i18n';

export interface StrengthRemindersCardProps {
  plan: StrengthSportPlan | null;
  syncImpl?: typeof syncSSReminders;
}

type Translate = (ru: string, en?: string) => string;

const KIND_RU: Record<SSReminder['kind'], string> = {
  session: 'Тренировка',
  weigh_in: 'Взвешивание',
  competition: 'Старт',
};

const KIND_EN: Record<SSReminder['kind'], string> = {
  session: 'Workout',
  weigh_in: 'Weigh-in',
  competition: 'Competition',
};

function shortTime(atISO: string): string {
  return atISO.length >= 16 ? atISO.slice(11, 16) : '';
}

function statusText(res: SSSyncRemindersResult, L: Translate): string {
  if (res.status === 'scheduled') return L(`Запланировано: ${res.scheduled}`, `Scheduled: ${res.scheduled}`);
  if (res.status === 'denied')
    return (
      res.note ||
      L(
        'Разрешение на уведомления не выдано — включите в настройках',
        'Notification permission was not granted — enable it in settings',
      )
    );
  if (res.status === 'error')
    return res.note || L('Не удалось запланировать напоминания', 'Failed to schedule reminders');
  if (res.status === 'preview') return res.note || L('Превью расписания', 'Schedule preview');
  return res.note || L('Локальные уведомления недоступны', 'Local notifications are unavailable');
}

export const StrengthRemindersCard: React.FC<StrengthRemindersCardProps> = ({ plan, syncImpl }) => {
  const { L } = useSsT();
  const desktop = isDesktopApp();
  const reminders = React.useMemo(() => buildSSReminderPlan(plan), [plan]);
  const quiet = loadQuietHoursPrefs();
  const quietNote = isQuietActive(quiet)
    ? L(
        ` С учётом тихих часов: срабатывания в ${quiet.quietStart}–${quiet.quietEnd} перенесены на ${quiet.quietEnd}.`,
        ` Quiet hours ${quiet.quietStart}–${quiet.quietEnd}: notifications in that window are moved to ${quiet.quietEnd}.`,
      )
    : '';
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
        note: L('Не удалось включить напоминания (ошибка)', 'Failed to enable reminders (error)'),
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
      setCancelMsg(
        res.cancelled > 0
          ? L(`Отменено: ${res.cancelled}`, `Cancelled: ${res.cancelled}`)
          : L('Активных напоминаний нет', 'No active reminders'),
      );
    } catch {
      setCancelMsg(L('Не удалось отменить напоминания', 'Failed to cancel reminders'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div data-ss="reminders-card">
      <SectionCard
        icon="⏰"
        title={L('Напоминания', 'Reminders')}
        subtitle={
          desktop
            ? L(
                'локальные уведомления Windows (в фоне, в т.ч. при закрытом приложении)',
                'Windows local notifications (background, incl. when the app is closed)',
              )
            : L(
                'локальные уведомления (APK) · превью расписания в веб',
                'local notifications (APK) · schedule preview on web',
              )
        }
        collapsible
        lazyBody
        defaultOpen={false}
        summary={L(
          `${reminders.length} напоминаний`,
          `${reminders.length} ${reminders.length === 1 ? 'reminder' : 'reminders'}`,
        )}
      >
        {reminders.length === 0 ? (
          <div data-reminders-empty style={{ fontSize: 12, color: TEXT_3, lineHeight: 1.45 }}>
            {L(
              'Нет будущих напоминаний в горизонте 21 дн. Напоминания — помощник, не медицинская рекомендация.',
              'No upcoming reminders within 21 days. Reminders are an aid, not medical advice.',
            )}
          </div>
        ) : (
          <div
            style={{ display: 'flex', flexDirection: 'column', gap: 6 }}
            role="list"
            aria-label={L('Ближайшие напоминания', 'Upcoming reminders')}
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
                  border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
                  borderRadius: 12,
                  padding: '8px 10px',
                  background: 'var(--surface-2, #181d26)',
                  fontSize: 12,
                  color: 'var(--text, #f8fafc)',
                  lineHeight: 1.4,
                }}
              >
                <Highlight>{`${r.dateISO} · ${shortTime(r.atISO)}`}</Highlight>
                <span style={{ flex: 1, minWidth: 120, fontWeight: 700 }}>{r.title}</span>
                <Badge>{L(KIND_RU[r.kind] ?? r.kind, KIND_EN[r.kind] ?? r.kind)}</Badge>
              </div>
            ))}
            {reminders.length > 8 && (
              <div style={{ fontSize: 11, color: TEXT_3, lineHeight: 1.45 }}>
                {L(
                  `Показаны 8 из ${reminders.length} — полный список в календаре и .ics.`,
                  `Showing 8 of ${reminders.length} — see the full list in the calendar and .ics.`,
                )}
              </div>
            )}
          </div>
        )}

        <InfoBanner tone="info">
          {desktop
            ? L(
                'Локальные уведомления Windows (приходят в фоне, в т.ч. при закрытом приложении). Время тренировок 09:00/18:00, старта 09:00, взвешивания 07:00 — условное, уточните расписание. Напоминания — помощник, не медицинская рекомендация.',
                'On Windows — background notifications (also when the app is closed). Session times 09:00/18:00, competition 09:00 and weigh-in 07:00 are tentative — check the schedule. Reminders are an aid, not medical advice.',
              )
            : L(
                'В APK — локальные уведомления (приходят в фоне). В веб/TG напоминания не отправляются — используйте календарь и .ics. Время тренировок 09:00/18:00, старта 09:00, взвешивания 07:00 — условное, уточните расписание. Напоминания — помощник, не медицинская рекомендация.',
                'In APK — local notifications (arrive in the background). On web/TG reminders are not sent — use the calendar and .ics. Session times 09:00/18:00, competition 09:00 and weigh-in 07:00 are tentative — check the schedule. Reminders are an aid, not medical advice.',
              )}
          {quietNote}
        </InfoBanner>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            data-ss="reminders-enable"
            onClick={() => void onEnable()}
            disabled={!plan || busy}
            style={{ ...BTN_SMALL, minHeight: 44, opacity: !plan || busy ? 0.5 : 1 }}
          >
            {L('Включить напоминания', 'Enable reminders')}
          </button>
          <button
            type="button"
            data-ss="reminders-disable"
            onClick={() => void onDisable()}
            disabled={busy}
            style={{
              ...BTN_SMALL,
              minHeight: 44,
              background: 'var(--surface-2, #181d26)',
              color: 'var(--text, #f8fafc)',
              opacity: busy ? 0.5 : 1,
            }}
          >
            {L('Выключить', 'Disable')}
          </button>
        </div>

        {status && (
          <div
            data-reminders-status={status.status}
            role="status"
            aria-live="polite"
            style={{ fontSize: 12, color: 'var(--text, #f8fafc)', lineHeight: 1.45 }}
          >
            {statusText(status, L)}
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
