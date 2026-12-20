/**
 * WebPushCard — честный контрол фоновых web push для web/TG (APK использует
 * системные уведомления). Без VAPID/облака/привязки показывает причину и не
 * предлагает фиктивное включение.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { pick, useLocale } from '../../../data/interactions-labels';
import { colors, withAlpha } from './ui';
import {
  WEB_PUSH_EVENT,
  describeWebPushReason,
  disableWebPush,
  enableWebPush,
  getWebPushCapability,
  getWebPushPrefs,
  isWebPushEnabled,
} from '../../../core/web-push';

export const WebPushCard: React.FC = () => {
  const locale = useLocale();
  const [cap, setCap] = useState(() => getWebPushCapability());
  const [enabled, setEnabled] = useState(() => isWebPushEnabled());
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(() => {
    setCap(getWebPushCapability());
    setEnabled(isWebPushEnabled());
  }, []);

  useEffect(() => {
    const onStatus = () => refresh();
    window.addEventListener(WEB_PUSH_EVENT, onStatus);
    window.addEventListener('storage', onStatus);
    window.addEventListener('focus', onStatus);
    return () => {
      window.removeEventListener(WEB_PUSH_EVENT, onStatus);
      window.removeEventListener('storage', onStatus);
      window.removeEventListener('focus', onStatus);
    };
  }, [refresh]);

  const toggle = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    let actionOk = false;
    try {
      if (enabled) {
        const res = await disableWebPush();
        if (!res.ok) {
          const detail = res.detail ? ` (${res.detail})` : '';
          setError(describeWebPushReason(res.error ?? 'exception', cap, locale) + detail);
        } else {
          actionOk = true;
          setNotice(pick(locale, 'Web push выключен.', 'Web push disabled.'));
        }
      } else {
        const res = await enableWebPush();
        if (!res.ok) {
          const reason = res.error ?? 'exception';
          const detail = res.detail && res.error === 'server' ? ` (${res.detail})` : '';
          setError(describeWebPushReason(reason, cap, locale) + detail);
        } else {
          actionOk = true;
          setNotice(
            pick(
              locale,
              'Web push включён — фоновые напоминания придут, даже если вкладка закрыта.',
              'Web push enabled — reminders will arrive in the background.',
            ),
          );
        }
      }
      // Статус обновляем сразу после действия (до фонового пересбора расписания).
      refresh();
      // Пересобираем расписание: включение загрузит текущие задания, выключение
      // снимет их и вернёт локальные таймеры, если push недоступен.
      if (actionOk) {
        try {
          const mod = await import('../../../core/notifications');
          if (typeof mod.queueDueNotificationSync === 'function') void mod.queueDueNotificationSync(0);
        } catch {
          /* ignore */
        }
      }
    } catch (err) {
      setError((err instanceof Error ? err.message : String(err)).slice(0, 200));
    }
    refresh();
    setBusy(false);
  };

  const prefs = getWebPushPrefs();
  const statusText = enabled
    ? pick(locale, 'включены', 'enabled')
    : cap.supported
      ? pick(locale, 'доступны', 'available')
      : pick(locale, 'недоступны', 'unavailable');

  return (
    <div
      data-settings="web-push-card"
      style={{
        marginTop: 10,
        padding: '10px 12px',
        borderRadius: 12,
        border: `1px solid ${withAlpha(colors.blue, '40')}`,
        background: withAlpha(colors.blue, '10'),
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <strong style={{ fontSize: 12.5, color: colors.text }}>
          {pick(locale, 'Фоновые web push', 'Background web push')}
        </strong>
        <span
          data-settings="web-push-status"
          data-supported={cap.supported ? 'true' : 'false'}
          data-enabled={enabled ? 'true' : 'false'}
          style={{ fontSize: 11, color: colors.textSubtle }}
        >
          {statusText}
        </span>
      </div>
      <div data-settings="web-push-detail" style={{ fontSize: 11, color: colors.textSubtle, lineHeight: 1.45 }}>
        {cap.supported
          ? pick(
              locale,
              'Фоновые напоминания web/TG через push-сервер (VAPID). В APK работают системные уведомления.',
              'Background web/TG reminders via push server (VAPID). APK uses system notifications.',
            )
          : describeWebPushReason(cap.reason, cap, locale)}
        {enabled && prefs.lastSyncAt
          ? ` · ${pick(locale, 'синк', 'synced')}: ${new Date(prefs.lastSyncAt).toLocaleTimeString(
              locale === 'en' ? 'en-US' : 'ru-RU',
              { hour: '2-digit', minute: '2-digit' },
            )}`
          : ''}
      </div>
      {(cap.supported || enabled) && (
        <button
          type="button"
          className="pf-focus"
          data-settings="web-push-toggle"
          disabled={busy}
          aria-label={
            enabled
              ? pick(locale, 'Выключить web push', 'Disable web push')
              : pick(locale, 'Включить web push', 'Enable web push')
          }
          onClick={() => void toggle()}
          style={{
            minHeight: 44,
            minWidth: 44,
            padding: '0 14px',
            borderRadius: 12,
            border: '1px solid rgba(255,255,255,0.18)',
            background: enabled ? 'rgba(255,255,255,0.06)' : withAlpha(colors.blue, '38'),
            color: colors.text,
            fontSize: 12.5,
            fontWeight: 800,
            cursor: busy ? 'wait' : 'pointer',
            opacity: busy ? 0.6 : 1,
            alignSelf: 'flex-start',
          }}
        >
          {busy
            ? pick(locale, 'Подождите…', 'Working…')
            : enabled
              ? pick(locale, 'Выключить web push', 'Disable web push')
              : pick(locale, 'Включить web push', 'Enable web push')}
        </button>
      )}
      {error && (
        <div
          role="alert"
          data-settings="web-push-error"
          style={{ fontSize: 11.5, color: colors.danger, lineHeight: 1.45 }}
        >
          {error}
        </div>
      )}
      {notice && !error && (
        <div
          role="status"
          data-settings="web-push-notice"
          style={{ fontSize: 11.5, color: colors.textMuted, lineHeight: 1.45 }}
        >
          {notice}
        </div>
      )}
    </div>
  );
};
