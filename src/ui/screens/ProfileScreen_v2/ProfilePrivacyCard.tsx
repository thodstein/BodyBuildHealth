/**
 * ProfilePrivacyCard — видимость профиля (private / friends / public).
 *
 * Пока серверная модель не включена (флаг сборки + привязанное облако), активен
 * только режим «Только я»; friends/public показываются disabled с честной
 * причиной — никакой локальной имитации публичности.
 */
import React, { useState } from 'react';
import { useProfileRefresh } from '../../../core/profile-manager';
import { pick, useLocale } from '../../../data/interactions-labels';
import { colors, withAlpha } from './ui';
import {
  PROFILE_PRIVACY_LEVELS,
  describePrivacyReason,
  getLocalPrivacyPreference,
  getProfilePrivacyCapability,
  setPrivacyLevel,
  type ProfilePrivacyLevel,
} from '../../../core/profile-privacy';

export const ProfilePrivacyCard: React.FC = () => {
  useProfileRefresh();
  const locale = useLocale();
  const [busy, setBusy] = useState<ProfilePrivacyLevel | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const current = getLocalPrivacyPreference();
  const cap = getProfilePrivacyCapability();

  const choose = async (level: ProfilePrivacyLevel) => {
    if (level === current || busy) return;
    if (!cap.enforceable.includes(level)) {
      setNotice(null);
      setError(describePrivacyReason(cap.reason, locale));
      return;
    }
    setBusy(level);
    setError(null);
    setNotice(null);
    const res = await setPrivacyLevel(level);
    if (res.ok) {
      const meta = PROFILE_PRIVACY_LEVELS.find((l) => l.id === res.level);
      setNotice(
        `${pick(locale, 'Уровень видимости:', 'Visibility level:')} ${locale === 'en' ? (meta?.labelEn ?? res.level) : (meta?.labelRu ?? res.level)}`,
      );
    } else {
      setError(
        res.error
          ? describePrivacyReason(res.error, locale)
          : pick(locale, 'Не удалось сохранить уровень.', 'Could not save visibility level.'),
      );
    }
    setBusy(null);
  };

  return (
    <div
      data-settings="privacy-card"
      style={{
        marginTop: 12,
        padding: '10px 12px',
        borderRadius: 12,
        border: `1px solid ${withAlpha(colors.green, '40')}`,
        background: withAlpha(colors.green, '10'),
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <strong style={{ fontSize: 12.5, color: colors.text }}>
          {pick(locale, 'Приватность профиля', 'Profile privacy')}
        </strong>
        <span data-settings="privacy-current" style={{ fontSize: 11, color: colors.textSubtle }}>
          {locale === 'en'
            ? (PROFILE_PRIVACY_LEVELS.find((l) => l.id === current)?.labelEn ?? current)
            : (PROFILE_PRIVACY_LEVELS.find((l) => l.id === current)?.labelRu ?? current)}
        </span>
      </div>
      <div
        role="radiogroup"
        aria-label={pick(locale, 'Видимость профиля', 'Profile visibility')}
        data-settings="privacy-options"
        style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}
      >
        {PROFILE_PRIVACY_LEVELS.map((l) => {
          const active = l.id === current;
          const available = cap.enforceable.includes(l.id);
          const label = locale === 'en' ? l.labelEn : l.labelRu;
          const desc = locale === 'en' ? l.descEn : l.descRu;
          const title = available ? desc : describePrivacyReason(cap.reason, locale);
          return (
            <button
              key={l.id}
              type="button"
              role="radio"
              aria-checked={active}
              aria-label={label}
              aria-disabled={!available || busy !== null ? true : undefined}
              disabled={!available || busy !== null}
              data-settings="privacy-option"
              data-level={l.id}
              data-available={available ? 'true' : 'false'}
              title={title}
              onClick={() => void choose(l.id)}
              style={{
                minHeight: 44,
                minWidth: 44,
                padding: '0 12px',
                borderRadius: 10,
                fontSize: 11.5,
                fontWeight: active ? 800 : 600,
                border: `1px solid ${active ? withAlpha(colors.green, '80') : 'rgba(255,255,255,0.16)'}`,
                background: active ? withAlpha(colors.green, '24') : 'transparent',
                color: active ? colors.text : available ? colors.textMuted : colors.textSubtle,
                opacity: available ? 1 : 0.55,
                cursor: available && busy === null ? 'pointer' : 'not-allowed',
              }}
            >
              {label}
            </button>
          );
        })}
      </div>
      <div data-settings="privacy-hint" style={{ fontSize: 11, color: colors.textSubtle, lineHeight: 1.45 }}>
        {cap.serverBacked
          ? pick(
              locale,
              'Серверная модель видимости включена: друзья подтверждаются заявками, публичная карточка отдаётся только по ACL.',
              'Server visibility model is enabled: friends are confirmed by requests, public card is served by ACL only.',
            )
          : describePrivacyReason(cap.reason, locale)}
      </div>
      {error && (
        <div
          role="alert"
          data-settings="privacy-error"
          style={{ fontSize: 11.5, color: colors.danger, lineHeight: 1.45 }}
        >
          {error}
        </div>
      )}
      {notice && !error && (
        <div
          role="status"
          data-settings="privacy-notice"
          style={{ fontSize: 11.5, color: colors.textMuted, lineHeight: 1.45 }}
        >
          {notice}
        </div>
      )}
    </div>
  );
};
