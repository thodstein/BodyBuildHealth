/**
 * RestAlarmBanner.tsx — «отдых закончится молча / может опоздать».
 *
 * Зачем: LocalNotifications можно отклонить (Android 13+), а без гранта
 * `scheduleLocalNotificationAt` возвращает false — таймер на экране идёт, но
 * свёрнутое приложение не разбудит. Баннер не блокирует тренировку: он объясняет,
 * почему не будет сигнала, и ведёт туда, где это включается.
 *
 * `denied` — уведомления запрещены; `inexact` — разрешены, но точные будильники
 * выключены (Doze может задержать сигнал). Вне APK не рендерится.
 */
import React from 'react';

export type RestAlarmIssue = 'denied' | 'inexact';

export interface RestAlarmBannerProps {
  issue: RestAlarmIssue;
  /** Открыть системные настройки (уведомления или точные будильники). */
  onOpen: () => void;
  /** Скрыть до конца сессии. */
  onDismiss: () => void;
}

export const RestAlarmBanner: React.FC<RestAlarmBannerProps> = ({ issue, onOpen, onDismiss }) => {
  const denied = issue === 'denied';
  return (
    <div
      data-session="rest-alarm-banner"
      role="status"
      style={{
        display: 'flex',
        gap: 8,
        alignItems: 'center',
        marginTop: 8,
        padding: '8px 10px',
        borderRadius: 'var(--ath-radius-sm, 10px)',
        background: 'var(--warn-soft, rgba(255,165,2,0.14))',
        border: '1px solid var(--warning, #ffa502)',
      }}
    >
      <span style={{ flex: 1, minWidth: 0, fontSize: 11, color: 'var(--text, #f8fafc)', lineHeight: 1.35 }}>
        {denied
          ? 'Уведомления об отдыхе выключены — сигнал не придёт, пока приложение открыто.'
          : 'Сигнал об отдыхе может опоздать: разрешите точные будильники в настройках.'}
      </span>
      <button
        type="button"
        data-act="rest-alarm-settings"
        onClick={onOpen}
        style={{
          minWidth: 44,
          minHeight: 44,
          padding: '0 10px',
          borderRadius: 8,
          border: '1px solid var(--warning, #ffa502)',
          background: 'var(--warn-soft, rgba(255,165,2,0.14))',
          color: 'var(--warning, #ffa502)',
          fontSize: 11,
          fontWeight: 800,
          cursor: 'pointer',
          flexShrink: 0,
        }}
      >
        Настройки
      </button>
      <button
        type="button"
        data-act="rest-alarm-dismiss"
        aria-label="Скрыть предупреждение об уведомлениях"
        onClick={onDismiss}
        style={{
          minWidth: 44,
          minHeight: 44,
          padding: 0,
          borderRadius: 8,
          border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
          background: 'transparent',
          color: 'var(--text, #f8fafc)',
          fontSize: 12,
          cursor: 'pointer',
          flexShrink: 0,
        }}
      >
        ✕
      </button>
    </div>
  );
};
